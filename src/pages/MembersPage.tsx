import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Search, X } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { DelayedFallback } from "@/components/DelayedFallback";
import { PageTransition } from "@/components/PageTransition";
import {
  fetchApprovedMembers,
  MEMBERS_QUERY_KEY,
} from "@/features/members/api";
import { getAvatarImageStyle } from "@/lib/avatar";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

type RoleFilter = "all" | "admin" | "member";

const ROLE_FILTERS: Array<{ value: RoleFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "admin", label: "Owners" },
  { value: "member", label: "Members" },
];

function formatJoined(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

export function MembersPage() {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");

  const {
    data: members = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: MEMBERS_QUERY_KEY,
    queryFn: fetchApprovedMembers,
  });

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((member) => {
      if (roleFilter !== "all" && member.role !== roleFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        member.display_name ?? "",
        member.username,
        member.custom_title ?? "",
        member.bio ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [members, roleFilter, search]);

  return (
    <PageTransition className="space-y-10 sm:space-y-12">
      <section className="space-y-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold text-text sm:text-4xl">
              Members
            </h1>
            <p className="text-sm text-muted">
              Click any member to view their profile, bio, and links.
            </p>
          </div>

          <span className="font-mono text-xs tabular-nums text-muted">
            {filteredMembers.length} of {members.length}
          </span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, @username, title, or bio"
              aria-label="Search members"
              className="min-h-[44px] w-full rounded-base border border-border bg-surface py-2 pr-10 pl-10 text-base text-text placeholder:text-muted transition-colors duration-150 hover:border-border-strong focus:border-text focus:outline-none sm:min-h-0 sm:text-sm"
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-muted hover:text-text"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-3 border border-border bg-surface sm:inline-grid">
            {ROLE_FILTERS.map((tab) => {
              const active = roleFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setRoleFilter(tab.value)}
                  className={`relative min-h-[44px] cursor-pointer px-4 py-2 text-xs font-medium transition-colors duration-150 sm:min-h-0 ${
                    active ? "text-bg" : "text-muted hover:text-text"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="members-role-filter"
                      transition={{ duration: 0.18, ease: EASE_OUT }}
                      className="absolute inset-0 bg-text"
                    />
                  ) : null}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {isLoading ? (
        <DelayedFallback delayMs={250}>
          <p className="text-sm text-muted">Loading members...</p>
        </DelayedFallback>
      ) : error ? (
        <p role="alert" className="text-sm text-danger">
          Could not load members. Make sure you ran{" "}
          <code className="font-mono text-text">
            supabase/members_upgrade.sql
          </code>{" "}
          in Supabase SQL Editor.
        </p>
      ) : filteredMembers.length === 0 ? (
        <div className="border border-border bg-surface p-5 text-sm text-muted">
          {members.length === 0
            ? "No approved members yet."
            : "No members match your search."}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {filteredMembers.map((member, index) => {
            const name = member.display_name || member.username;
            const initial = name.trim().charAt(0).toUpperCase() || "?";

            return (
              <motion.div
                key={member.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.2,
                  delay: Math.min(index * 0.025, 0.2),
                  ease: EASE_OUT,
                }}
              >
                <Link
                  to={`/members/${encodeURIComponent(member.username)}`}
                  className="group flex h-full flex-col border border-border bg-surface transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                >
                  <div className="aspect-square w-full overflow-hidden border-b border-border bg-bg">
                    {member.avatar_url ? (
                      <img
                        src={member.avatar_url}
                        alt={`${name} profile picture`}
                        style={getAvatarImageStyle(member.avatar_url)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-3xl font-semibold text-muted">
                        {initial}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="truncate text-sm font-semibold text-text transition-colors duration-150 group-hover:text-accent">
                          {name}
                        </h2>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-text"
                          aria-hidden="true"
                        />
                      </div>

                      {member.custom_title ? (
                        <p className="truncate font-mono text-[11px] text-accent">
                          {member.custom_title}
                        </p>
                      ) : null}

                      {member.bio ? (
                        <p className="line-clamp-2 text-xs leading-5 text-muted">
                          {member.bio}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-border pt-2 font-mono text-[11px] text-muted">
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
