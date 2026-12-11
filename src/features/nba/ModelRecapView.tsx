import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import { formatAmericanOdds } from "./sportsbookLinks";
import { rankHottestProps } from "./streakEngine";
import {
  CORE_NBA_STATS,
  type EvaluatedProp,
  type NbaPlayerSlateData,
  type NbaStatKey,
  type PropDirection,
  type PropDirectionFilter,
  type PropSortMode,
  type RecapBucket,
  type TeamDefenseProfile,
} from "./types";

export interface RecapDaySlate {
  date: string;
  games: number;
  hasBookLines: boolean;
  players: NbaPlayerSlateData[];
}

interface ModelRecapViewProps {
  slates: RecapDaySlate[] | undefined;
  defenseByTeam: Record<string, TeamDefenseProfile> | undefined;
  isLoading: boolean;
  onOpenDate: (isoDate: string) => void;
}

interface ExtendedBucket extends RecapBucket {
  marginSum: number;
  units: number;
}

function emptyBucket(): ExtendedBucket {
  return { hits: 0, total: 0, marginSum: 0, units: 0 };
}

function profitForAmericanOdds(odds: number): number {
  return odds > 0 ? odds / 100 : 100 / Math.abs(odds);
}

function addToBucket(bucket: ExtendedBucket, prop: EvaluatedProp) {
  const actual = prop.todayOutcome?.value ?? 0;
  const hit = prop.todayOutcome?.status === "hit";
  const margin =
    prop.direction === "over" ? actual - prop.line : prop.line - actual;
  bucket.total += 1;
  if (hit) {
    bucket.hits += 1;
    bucket.units += profitForAmericanOdds(prop.bookOdds ?? -110);
  } else {
    bucket.units -= 1;
  }
  bucket.marginSum += margin;
}

function pctOf(b: RecapBucket): number {
  return b.total > 0 ? Math.round((b.hits / b.total) * 100) : 0;
}

function fmtPct(b: RecapBucket): string {
  return b.total > 0 ? `${((b.hits / b.total) * 100).toFixed(1)}%` : "—";
}

function fmtUnits(u: number): string {
  const sign = u >= 0 ? "+" : "";
  return `${sign}${u.toFixed(1)}u`;
}

function pctColor(pct: number, total: number): string {
  if (total === 0) return "text-muted";
  if (pct >= 55) return "text-[#22c55e]";
  if (pct < 50) return "text-[#ef4444]";
  return "text-text";
}

function barColor(pct: number): string {
  if (pct >= 55) return "bg-[#22c55e]";
  if (pct < 50) return "bg-[#ef4444]";
  return "bg-accent";
}

function hasRedFlag(p: NbaPlayerSlateData): boolean {
  return (
    Boolean(p.isB2B) ||
    Boolean(p.minutesRestriction) ||
    (typeof p.spreadAbs === "number" && p.spreadAbs >= 11)
  );
}

function HitBar({ bucket }: { bucket: RecapBucket }) {
  const pct = pctOf(bucket);
  return (
    <div className="h-1.5 w-full overflow-hidden bg-bg">
      <div
        className={`h-full transition-all ${barColor(pct)}`}
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </div>
  );
}

export function ModelRecapView({
  slates,
  defenseByTeam,
  isLoading,
  onOpenDate,
}: ModelRecapViewProps) {
  const [sideFilter, setSideFilter] = useState<PropDirectionFilter>("ALL");
  const [minL5Hits, setMinL5Hits] = useState<number>(4);
  const [sortBy, setSortBy] = useState<PropSortMode>("hot");
  const [booksOnly, setBooksOnly] = useState<boolean>(false);
  const [hideRedFlags, setHideRedFlags] = useState<boolean>(false);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [expandedTab, setExpandedTab] = useState<"all" | "over" | "under">("all");

  const anySlateHasBookLines = useMemo(
    () => Boolean(slates?.some((s) => s.hasBookLines)),
    [slates],
  );

  const summary = useMemo(() => {
    if (!slates || slates.length === 0) return null;

    const overall = emptyBucket();
    const overallOver = emptyBucket();
    const overallUnder = emptyBucket();
    const top5 = emptyBucket();
    const top10 = emptyBucket();
    const top10Over = emptyBucket();
    const top10Under = emptyBucket();
    const smash = emptyBucket();
    const smashOver = emptyBucket();
    const smashUnder = emptyBucket();

    const byStat = {} as Record<
      NbaStatKey,
      { all: ExtendedBucket; over: ExtendedBucket; under: ExtendedBucket }
    >;
    for (const st of CORE_NBA_STATS) {
      byStat[st] = {
        all: emptyBucket(),
        over: emptyBucket(),
        under: emptyBucket(),
      };
    }

    const byL5: Record<"5/5" | "4/5" | "<=3/5", ExtendedBucket> = {
      "5/5": emptyBucket(),
      "4/5": emptyBucket(),
      "<=3/5": emptyBucket(),
    };

    const byMatchup: Record<"smash" | "good" | "neutral" | "tough", ExtendedBucket> = {
      smash: emptyBucket(),
      good: emptyBucket(),
      neutral: emptyBucket(),
      tough: emptyBucket(),
    };

    const byHotTier: Record<"90+" | "80-89" | "70-79" | "<70", ExtendedBucket> = {
      "90+": emptyBucket(),
      "80-89": emptyBucket(),
      "70-79": emptyBucket(),
      "<70": emptyBucket(),
    };

    const byContext: Record<"clean" | "flagged" | "home" | "away", ExtendedBucket> = {
      clean: emptyBucket(),
      flagged: emptyBucket(),
      home: emptyBucket(),
      away: emptyBucket(),
    };

    const days: Array<{
      date: string;
      games: number;
      hasBookLines: boolean;
      pool: ExtendedBucket;
      top10All: ExtendedBucket;
      top10Over: ExtendedBucket;
      top10Under: ExtendedBucket;
      topPicksAll: EvaluatedProp[];
      topPicksOver: EvaluatedProp[];
      topPicksUnder: EvaluatedProp[];
    }> = [];

    const allTopPicks: Array<{ date: string; prop: EvaluatedProp; margin: number }> = [];

    for (const day of slates) {
      const applyBooks = booksOnly && day.hasBookLines;

      // Unified ranked list for the user's selected sideFilter (used for Top 5 / Top 10 / Pool)
      const unifiedRanked = rankHottestProps({
        players: day.players,
        direction: sideFilter,
        statFilter: "ALL",
        gameFilter: "ALL",
        minL5Hits,
        search: "",
        customLines: {},
        defenseByTeam,
        sortBy,
        hideRedFlags,
        booksOnly: applyBooks,
      }).filter((p) => p.todayOutcome && !p.todayOutcome.didNotPlay);

      const dayPool = emptyBucket();
      const dayTop10All = emptyBucket();
      const dayTop10Over = emptyBucket();
      const dayTop10Under = emptyBucket();

      for (const p of unifiedRanked) {
        addToBucket(overall, p);
        addToBucket(dayPool, p);
        if (p.direction === "over") addToBucket(overallOver, p);
        else addToBucket(overallUnder, p);

        if (byStat[p.stat]) {
          addToBucket(byStat[p.stat].all, p);
          if (p.direction === "over") addToBucket(byStat[p.stat].over, p);
          else addToBucket(byStat[p.stat].under, p);
        }

        if (p.l5Hits >= 5) addToBucket(byL5["5/5"], p);
        else if (p.l5Hits === 4) addToBucket(byL5["4/5"], p);
        else addToBucket(byL5["<=3/5"], p);

        const grade = p.matchup?.grade ?? "neutral";
        if (grade === "smash") {
          addToBucket(byMatchup.smash, p);
          addToBucket(smash, p);
          if (p.direction === "over") addToBucket(smashOver, p);
          else addToBucket(smashUnder, p);
        } else if (grade === "good") {
          addToBucket(byMatchup.good, p);
        } else if (grade === "tough") {
          addToBucket(byMatchup.tough, p);
        } else {
          addToBucket(byMatchup.neutral, p);
        }

        if (p.hotScore >= 90) addToBucket(byHotTier["90+"], p);
        else if (p.hotScore >= 80) addToBucket(byHotTier["80-89"], p);
        else if (p.hotScore >= 70) addToBucket(byHotTier["70-79"], p);
        else addToBucket(byHotTier["<70"], p);

        if (hasRedFlag(p.player)) addToBucket(byContext.flagged, p);
        else addToBucket(byContext.clean, p);

        if (p.player.isHome) addToBucket(byContext.home, p);
        else addToBucket(byContext.away, p);
      }

      for (const p of unifiedRanked.slice(0, 5)) {
        addToBucket(top5, p);
      }

      const dayTop10 = unifiedRanked.slice(0, 10);
      for (const p of dayTop10) {
        addToBucket(top10, p);
        addToBucket(dayTop10All, p);
        const actual = p.todayOutcome!.value;
        const margin = p.direction === "over" ? actual - p.line : p.line - actual;
        allTopPicks.push({ date: day.date, prop: p, margin });
      }

      // Separate Over & Under Top-10 benchmarks per day
      let topPicksOver: EvaluatedProp[] = [];
      let topPicksUnder: EvaluatedProp[] = [];
      for (const dir of ["over", "under"] as PropDirection[]) {
        const dirRanked =
          sideFilter === dir
            ? unifiedRanked
            : rankHottestProps({
                players: day.players,
                direction: dir,
                statFilter: "ALL",
                gameFilter: "ALL",
                minL5Hits,
                search: "",
                customLines: {},
                defenseByTeam,
                sortBy,
                hideRedFlags,
                booksOnly: applyBooks,
              }).filter((p) => p.todayOutcome && !p.todayOutcome.didNotPlay);

        const slice = dirRanked.slice(0, 10);
        if (dir === "over") topPicksOver = slice;
        else topPicksUnder = slice;

        for (const p of slice) {
          if (dir === "over") {
            addToBucket(dayTop10Over, p);
            addToBucket(top10Over, p);
          } else {
            addToBucket(dayTop10Under, p);
            addToBucket(top10Under, p);
          }
        }
      }

      days.push({
        date: day.date,
        games: day.games,
        hasBookLines: day.hasBookLines,
        pool: dayPool,
        top10All: dayTop10All,
        top10Over: dayTop10Over,
        top10Under: dayTop10Under,
        topPicksAll: dayTop10,
        topPicksOver,
        topPicksUnder,
      });
    }

    const biggestHits = [...allTopPicks]
      .filter((x) => x.prop.todayOutcome?.status === "hit")
      .sort((a, b) => b.margin - a.margin)
      .slice(0, 5);

    const biggestMisses = [...allTopPicks]
      .filter((x) => x.prop.todayOutcome?.status === "miss")
      .sort((a, b) => a.margin - b.margin)
      .slice(0, 5);

    return {
      overall,
      overallOver,
      overallUnder,
      top5,
      top10,
      top10Over,
      top10Under,
      smash,
      smashOver,
      smashUnder,
      byStat,
      byL5,
      byMatchup,
      byHotTier,
      byContext,
      days,
      biggestHits,
      biggestMisses,
    };
  }, [slates, sideFilter, minL5Hits, sortBy, booksOnly, hideRedFlags, defenseByTeam]);

  if (isLoading) {
    return (
      <div className="border border-border bg-surface p-8 text-center font-mono text-xs text-muted">
        Grading the last 5 NBA slates...
      </div>
    );
  }

  if (!summary || summary.days.length === 0) {
    return (
      <div className="border border-border bg-surface p-8 text-center font-mono text-xs text-muted">
        No finished NBA slates found in the last 5 days.
      </div>
    );
  }

  const kpiCards = [
    {
      label: "All Matching Props (L5d)",
      sub: `OVR ${fmtPct(summary.overallOver)} · UND ${fmtPct(summary.overallUnder)}`,
      bucket: summary.overall,
    },
    {
      label: "Top 5 Ranked / Day",
      sub: `Highest ${sortBy === "edge" ? "+Edge" : "Hot Score"} picks`,
      bucket: summary.top5,
    },
    {
      label: "Top 10 Ranked / Day",
      sub: `OVR ${summary.top10Over.hits}/${summary.top10Over.total} · UND ${summary.top10Under.hits}/${summary.top10Under.total}`,
      bucket: summary.top10,
    },
    {
      label: "Smash Matchups (L5d)",
      sub: `OVR ${fmtPct(summary.smashOver)} · UND ${fmtPct(summary.smashUnder)}`,
      bucket: summary.smash,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Interactive Model Recap Filter Bar */}
      <div className="space-y-3 border border-border bg-surface p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wide text-text">
              Model Performance Recap · Last {summary.days.length} Finished Slates
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-muted">
              Core 2-way markets (PTS, REB, AST, 3PM, PRA) · Est. units assume standard -110 vig (52.4% break-even)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 border-t border-border pt-3 lg:grid-cols-4">
          {/* Side */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] text-muted">Side</span>
            <div className="grid grid-cols-3 border border-border bg-bg">
              {(
                [
                  { id: "ALL", label: "Both" },
                  { id: "over", label: "Overs" },
                  { id: "under", label: "Unders" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSideFilter(opt.id)}
                  className={`h-8 cursor-pointer border-r border-border font-mono text-xs transition-colors last:border-r-0 ${
                    sideFilter === opt.id
                      ? opt.id === "over"
                        ? "bg-[#22c55e] font-semibold text-bg"
                        : opt.id === "under"
                          ? "bg-[#06b6d4] font-semibold text-bg"
                          : "bg-text font-semibold text-bg"
                      : "text-muted hover:text-text"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* L5 Hit Rate */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] text-muted">
              L5 Hit Rate Pool
            </span>
            <div className="grid grid-cols-3 border border-border bg-bg">
              {[
                { val: 0, label: "All" },
                { val: 4, label: "4/5+" },
                { val: 5, label: "5/5" },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setMinL5Hits(opt.val)}
                  className={`h-8 cursor-pointer border-r border-border font-mono text-xs transition-colors last:border-r-0 ${
                    minL5Hits === opt.val
                      ? "bg-accent font-semibold text-accent-text"
                      : "text-muted hover:text-text"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Ranking Basis */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] text-muted">
              Top-N Ranking Basis
            </span>
            <div className="grid grid-cols-2 border border-border bg-bg">
              {(
                [
                  { id: "hot", label: "Hottest" },
                  { id: "edge", label: "Best Edge" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`h-8 cursor-pointer border-r border-border font-mono text-xs transition-colors last:border-r-0 ${
                    sortBy === opt.id
                      ? "bg-text font-semibold text-bg"
                      : "text-muted hover:text-text"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Safety & Lines */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] text-muted">
              Lines &amp; Safety
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={!anySlateHasBookLines}
                onClick={() => setBooksOnly((p) => !p)}
                title={
                  anySlateHasBookLines
                    ? "Grade only props with saved pre-game book lines"
                    : "No saved pre-game book lines found in the last 5 days"
                }
                className={`h-8 flex-1 cursor-pointer border px-1.5 font-mono text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  booksOnly && anySlateHasBookLines
                    ? "border-text bg-text font-semibold text-bg"
                    : "border-border bg-bg text-muted hover:text-text"
                }`}
              >
                Book Lines
              </button>
              <button
                type="button"
                onClick={() => setHideRedFlags((p) => !p)}
                title="Exclude B2B, Minutes Restriction, and 11+ spread blowout spots"
                className={`h-8 flex-1 cursor-pointer border px-1.5 font-mono text-[11px] transition-colors ${
                  hideRedFlags
                    ? "border-[#22c55e] bg-[#22c55e] font-semibold text-bg"
                    : "border-border bg-bg text-muted hover:text-text"
                }`}
              >
                No Flags
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 1. Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const pct = pctOf(card.bucket);
          const units = card.bucket.units;
          return (
            <div
              key={card.label}
              className="space-y-2 border border-border bg-surface p-4 font-mono"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wide text-muted">
                  {card.label}
                </span>
                {card.bucket.total > 0 ? (
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      units >= 0 ? "text-[#22c55e]" : "text-[#ef4444]"
                    }`}
                  >
                    {fmtUnits(units)}
                  </span>
                ) : null}
              </div>
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-xl font-semibold text-text">
                  {card.bucket.hits}-{card.bucket.total - card.bucket.hits}
                </span>
                <span
                  className={`text-sm font-semibold ${pctColor(pct, card.bucket.total)}`}
                >
                  {fmtPct(card.bucket)}
                </span>
              </div>
              <HitBar bucket={card.bucket} />
              <span className="block text-[10px] text-muted">{card.sub}</span>
            </div>
          );
        })}
      </div>

      {/* 2. Model Signal Calibration (2x2 grid) */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Hot Score Calibration */}
        <div className="border border-border bg-surface p-4 font-mono">
          <p className="mb-3 text-xs font-semibold text-text">
            Hit Rate by Hot Score Tier
          </p>
          <div className="space-y-2.5">
            {(
              [
                { label: "90+ (Elite)", b: summary.byHotTier["90+"] },
                { label: "80–89 (Strong)", b: summary.byHotTier["80-89"] },
                { label: "70–79 (Solid)", b: summary.byHotTier["70-79"] },
                { label: "<70 (Baseline)", b: summary.byHotTier["<70"] },
              ] as const
            ).map((row) => (
              <div key={row.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-muted">{row.label}</span>
                  <span>
                    <strong className={pctColor(pctOf(row.b), row.b.total)}>
                      {fmtPct(row.b)}
                    </strong>{" "}
                    <span className="text-[11px] text-muted">
                      ({row.b.hits}/{row.b.total})
                    </span>
                  </span>
                </div>
                <HitBar bucket={row.b} />
              </div>
            ))}
          </div>
        </div>

        {/* Matchup Defense Grade Calibration */}
        <div className="border border-border bg-surface p-4 font-mono">
          <p className="mb-3 text-xs font-semibold text-text">
            Hit Rate by Opponent Defense Grade
          </p>
          <div className="space-y-2.5">
            {(
              [
                { label: "Smash (#25-30 O / #1-6 U)", b: summary.byMatchup.smash },
                { label: "Good (#20-24 O / #7-11 U)", b: summary.byMatchup.good },
                { label: "Neutral (#12-19)", b: summary.byMatchup.neutral },
                { label: "Tough (Against defense)", b: summary.byMatchup.tough },
              ] as const
            ).map((row) => (
              <div key={row.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-muted">{row.label}</span>
                  <span>
                    <strong className={pctColor(pctOf(row.b), row.b.total)}>
                      {fmtPct(row.b)}
                    </strong>{" "}
                    <span className="text-[11px] text-muted">
                      ({row.b.hits}/{row.b.total})
                    </span>
                  </span>
                </div>
                <HitBar bucket={row.b} />
              </div>
            ))}
          </div>
        </div>

        {/* L5 Streak Tier */}
        <div className="border border-border bg-surface p-4 font-mono">
          <p className="mb-3 text-xs font-semibold text-text">
            Hit Rate by L5 Streak Tier
          </p>
          <div className="space-y-2.5">
            {(
              [
                { label: "5/5 L5 Streak", b: summary.byL5["5/5"] },
                { label: "4/5 L5 Streak", b: summary.byL5["4/5"] },
                { label: "≤3/5 L5 (when All selected)", b: summary.byL5["<=3/5"] },
              ] as const
            ).map((row) => (
              <div key={row.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-muted">{row.label}</span>
                  <span>
                    <strong className={pctColor(pctOf(row.b), row.b.total)}>
                      {fmtPct(row.b)}
                    </strong>{" "}
                    <span className="text-[11px] text-muted">
                      ({row.b.hits}/{row.b.total})
                    </span>
                  </span>
                </div>
                <HitBar bucket={row.b} />
              </div>
            ))}
          </div>
        </div>

        {/* Context Splits (Home/Away & Flags) */}
        <div className="border border-border bg-surface p-4 font-mono">
          <p className="mb-3 text-xs font-semibold text-text">
            Context Splits (Venue &amp; Red Flags)
          </p>
          <div className="space-y-2.5">
            {(
              [
                { label: "Clean Spots (No Flags)", b: summary.byContext.clean },
                { label: "Flagged (B2B / Min Cap / Blowout)", b: summary.byContext.flagged },
                { label: "Home Players", b: summary.byContext.home },
                { label: "Away Players", b: summary.byContext.away },
              ] as const
            ).map((row) => (
              <div key={row.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-muted">{row.label}</span>
                  <span>
                    <strong className={pctColor(pctOf(row.b), row.b.total)}>
                      {fmtPct(row.b)}
                    </strong>{" "}
                    <span className="text-[11px] text-muted">
                      ({row.b.hits}/{row.b.total})
                    </span>
                  </span>
                </div>
                <HitBar bucket={row.b} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Hit Rate by Stat */}
      <div className="border border-border bg-surface p-4 font-mono">
        <p className="mb-3 text-xs font-semibold text-text">
          Hit Rate &amp; Avg Margin by Stat
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {CORE_NBA_STATS.map((st) => {
            const row = summary.byStat[st];
            const avgMargin =
              row.all.total > 0 ? row.all.marginSum / row.all.total : 0;
            return (
              <div
                key={st}
                className="space-y-1.5 border border-border bg-bg p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-accent">{st}</span>
                  <span
                    className={`font-semibold tabular-nums ${pctColor(pctOf(row.all), row.all.total)}`}
                  >
                    {fmtPct(row.all)}
                  </span>
                </div>
                <HitBar bucket={row.all} />
                <div className="space-y-0.5 pt-0.5 text-[11px] tabular-nums">
                  <span className="block text-muted">
                    OVR:{" "}
                    <strong className={pctColor(pctOf(row.over), row.over.total)}>
                      {fmtPct(row.over)}
                    </strong>{" "}
                    ({row.over.hits}/{row.over.total})
                  </span>
                  <span className="block text-muted">
                    UND:{" "}
                    <strong className={pctColor(pctOf(row.under), row.under.total)}>
                      {fmtPct(row.under)}
                    </strong>{" "}
                    ({row.under.hits}/{row.under.total})
                  </span>
                  <span className="block text-[10px] text-muted">
                    Avg margin:{" "}
                    <strong
                      className={
                        avgMargin >= 0 ? "text-[#22c55e]" : "text-[#ef4444]"
                      }
                    >
                      {avgMargin >= 0 ? "+" : ""}
                      {avgMargin.toFixed(1)}
                    </strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Expandable Daily Breakdown */}
      <div className="border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 font-mono text-xs">
          <span className="font-semibold text-text">
            Daily Slate Breakdown (click any day to inspect Top 10 picks)
          </span>
          <span className="text-[11px] text-muted">
            Top-10 OVR/UND = 10 highest-ranked picks per side each day
          </span>
        </div>
        <div className="divide-y divide-border font-mono text-xs">
          {summary.days.map((d) => {
            const isOpen = expandedDate === d.date;
            return (
              <div key={d.date}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpandedDate(isOpen ? null : d.date)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setExpandedDate(isOpen ? null : d.date);
                    }
                  }}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-surface-hover"
                >
                  <div className="flex items-center gap-2">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-muted" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-muted" />
                    )}
                    <span className="font-semibold text-text">{d.date}</span>
                    <span className="text-[11px] text-muted">· {d.games}g</span>
                    <span
                      className={`border px-1.5 py-0.5 text-[10px] ${
                        d.hasBookLines
                          ? "border-[#22c55e] text-[#22c55e]"
                          : "border-border text-muted"
                      }`}
                    >
                      {d.hasBookLines ? "Book Lines" : "Avg Lines"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 tabular-nums">
                    <span className="text-muted">
                      Pool:{" "}
                      <strong className={pctColor(pctOf(d.pool), d.pool.total)}>
                        {d.pool.hits}/{d.pool.total} ({fmtPct(d.pool)})
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedDate(d.date);
                        setExpandedTab("over");
                      }}
                      className={`cursor-pointer border px-2 py-0.5 transition-colors ${
                        isOpen && expandedTab === "over"
                          ? "border-[#22c55e] bg-bg text-text"
                          : "border-transparent text-muted hover:border-border hover:bg-bg"
                      }`}
                    >
                      Top-10 OVR:{" "}
                      <strong
                        className={pctColor(
                          pctOf(d.top10Over),
                          d.top10Over.total,
                        )}
                      >
                        {d.top10Over.hits}/{d.top10Over.total}
                      </strong>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedDate(d.date);
                        setExpandedTab("under");
                      }}
                      className={`cursor-pointer border px-2 py-0.5 transition-colors ${
                        isOpen && expandedTab === "under"
                          ? "border-[#06b6d4] bg-bg text-text"
                          : "border-transparent text-muted hover:border-border hover:bg-bg"
                      }`}
                    >
                      Top-10 UND:{" "}
                      <strong
                        className={pctColor(
                          pctOf(d.top10Under),
                          d.top10Under.total,
                        )}
                      >
                        {d.top10Under.hits}/{d.top10Under.total}
                      </strong>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDate(d.date);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 border border-border bg-bg px-2 py-0.5 text-[10px] text-muted hover:border-text hover:text-text"
                    >
                      Open Slate
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isOpen ? (() => {
                  const activePicks =
                    expandedTab === "over"
                      ? d.topPicksOver
                      : expandedTab === "under"
                        ? d.topPicksUnder
                        : d.topPicksAll;
                  return (
                  <div className="border-t border-border bg-bg px-4 py-3">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex border border-border bg-surface">
                        {(
                          [
                            { id: "all", label: `Combined (${d.topPicksAll.length})` },
                            { id: "over", label: `Top 10 Overs (${d.top10Over.hits}/${d.top10Over.total})` },
                            { id: "under", label: `Top 10 Unders (${d.top10Under.hits}/${d.top10Under.total})` },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setExpandedTab(tab.id)}
                            className={`h-7 cursor-pointer border-r border-border px-2.5 text-[11px] transition-colors last:border-r-0 ${
                              expandedTab === tab.id
                                ? tab.id === "over"
                                  ? "bg-[#22c55e] font-semibold text-bg"
                                  : tab.id === "under"
                                    ? "bg-[#06b6d4] font-semibold text-bg"
                                    : "bg-text font-semibold text-bg"
                                : "text-muted hover:text-text"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] text-muted">
                        Sorted by {sortBy === "edge" ? "Best Edge" : "Hot Score"}
                      </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {activePicks.map((p, idx) => {
                        const hit = p.todayOutcome?.status === "hit";
                        return (
                          <div
                            key={`${d.date}-${expandedTab}-${p.key}-${p.direction}`}
                            className="flex items-center justify-between gap-2 border border-border bg-surface px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-text">
                                <span className="mr-1.5 text-muted">
                                  #{idx + 1}
                                </span>
                                {p.player.name}
                              </p>
                              <p className="text-[11px] text-accent">
                                {p.direction === "over" ? "O" : "U"}
                                {p.line.toFixed(1)} {p.stat}{" "}
                                {p.bookOdds !== undefined ? (
                                  <span className="font-semibold text-text">
                                    ({formatAmericanOdds(p.bookOdds)})
                                  </span>
                                ) : (
                                  <span className="text-muted">(-110 est)</span>
                                )}{" "}
                                <span className="text-muted">
                                  · Final: {p.todayOutcome?.value} · L5:{" "}
                                  {p.l5Hits}/{p.l5Total} · Score {p.hotScore}
                                </span>
                              </p>
                            </div>
                            <span
                              className={`shrink-0 px-1.5 py-0.5 text-[10px] font-semibold ${
                                hit
                                  ? "bg-[#22c55e] text-bg"
                                  : "bg-[#ef4444] text-white"
                              }`}
                            >
                              {hit ? "HIT" : "MISS"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  );
                })() : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Biggest Hits & Biggest Misses (from Top-10 Picks) */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="border border-border bg-surface p-4 font-mono">
          <p className="mb-2.5 text-xs font-semibold text-[#22c55e]">
            Biggest Top-10 Hits (L5d)
          </p>
          <div className="space-y-1.5 text-xs">
            {summary.biggestHits.map(({ date, prop, margin }) => (
              <div
                key={`hit-${date}-${prop.key}-${prop.direction}`}
                className="flex items-center justify-between gap-2 border border-border bg-bg px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <span className="truncate font-semibold text-text">
                    {prop.player.name}
                  </span>{" "}
                  <span className="text-accent">
                    {prop.direction === "over" ? "O" : "U"}
                    {prop.line.toFixed(1)} {prop.stat}
                  </span>{" "}
                  <span className="text-[11px] text-muted">
                    {prop.bookOdds !== undefined
                      ? `(${formatAmericanOdds(prop.bookOdds)})`
                      : "(-110 est)"}
                  </span>
                  <span className="block text-[10px] text-muted">
                    {date} · Final: {prop.todayOutcome?.value}
                  </span>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-[#22c55e]">
                  +{margin.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-border bg-surface p-4 font-mono">
          <p className="mb-2.5 text-xs font-semibold text-[#ef4444]">
            Biggest Top-10 Misses (L5d)
          </p>
          <div className="space-y-1.5 text-xs">
            {summary.biggestMisses.map(({ date, prop, margin }) => (
              <div
                key={`miss-${date}-${prop.key}-${prop.direction}`}
                className="flex items-center justify-between gap-2 border border-border bg-bg px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <span className="truncate font-semibold text-text">
                    {prop.player.name}
                  </span>{" "}
                  <span className="text-accent">
                    {prop.direction === "over" ? "O" : "U"}
                    {prop.line.toFixed(1)} {prop.stat}
                  </span>{" "}
                  <span className="text-[11px] text-muted">
                    {prop.bookOdds !== undefined
                      ? `(${formatAmericanOdds(prop.bookOdds)})`
                      : "(-110 est)"}
                  </span>
                  <span className="block text-[10px] text-muted">
                    {date} · Final: {prop.todayOutcome?.value}
                  </span>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-[#ef4444]">
                  {margin.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
