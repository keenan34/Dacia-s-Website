import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { motion } from "motion/react";
import { Link } from "react-router";
import { DelayedFallback } from "@/components/DelayedFallback";
import { PageTransition } from "@/components/PageTransition";
import {
  fetchApprovedMembers,
  MEMBERS_QUERY_KEY,
} from "@/features/members/api";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

function formatJoined(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

export function MembersPage() {
  const {
    data: members = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: MEMBERS_QUERY_KEY,
    queryFn: fetchApprovedMembers,
  });

  return (
    <PageTransition className="space-y-10 sm:space-y-12">
      <section className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-text sm:text-4xl">
            Members
          </h1>
          <p className="text-sm text-muted">
            Click any member to view their profile.
          </p>
        </div>

        <span className="font-mono text-xs tabular-nums text-muted">
          {members.length} {members.length === 1 ? "member" : "members"}
        </span>
      </section>

      {isLoading ? (
        <DelayedFallback delayMs={250}>
          <p className="text-sm text-muted">Loading members...</p>
        </DelayedFallback>
      ) : error ? (
        <p role="alert" className="text-sm text-danger">
          Could not load members.
        </p>
      ) : members.length === 0 ? (
        <div className="border border-border bg-surface p-5 text-sm text-muted">
          No approved members yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {members.map((member, index) => {
            const name = member.display_name || member.username;
            const initial = name.trim().charAt(0).toUpperCase() || "?";

            return (
              <motion.div
                key={member.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.2,
                  delay: Math.min(index * 0.03, 0.25),
                  ease: EASE_OUT,
                }}
              >
                <Link
                  to={`/members/${encodeURIComponent(member.username)}`}
                  className="group block border border-border bg-surface transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                >
                  <div className="aspect-square w-full overflow-hidden border-b border-border bg-bg">
                    {member.avatar_url ? (
                      <img
                        src={member.avatar_url}
                        alt={`${name} profile picture`}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-3xl font-semibold text-muted">
                        {initial}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="truncate text-sm font-semibold text-text transition-colors duration-150 group-hover:text-accent">
                        {name}
                      </h2>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-text"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
                      <span className="truncate">@{member.username}</span>
                      <span className="shrink-0">
                        {formatJoined(member.created_at)}
                      </span>
                    </div>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}
    </PageTransition>
  );
}
