import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, Check, Copy, Expand, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Button } from "@/components/Button";
import { DelayedFallback } from "@/components/DelayedFallback";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchMemberByUsername } from "@/features/members/api";
import { getAvatarImageStyle } from "@/lib/avatar";

function formatJoined(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

function buildSocialUrl(
  platform: "instagram" | "steam" | "spotify",
  raw: string,
): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanHandle = trimmed.replace(/^@/, "");
  if (platform === "instagram") {
    return `https://instagram.com/${encodeURIComponent(cleanHandle)}`;
  }
  if (platform === "steam") {
    return `https://steamcommunity.com/id/${encodeURIComponent(cleanHandle)}`;
  }
  return `https://open.spotify.com/search/${encodeURIComponent(cleanHandle)}`;
}

export function MemberDetailPage() {
  const { username = "" } = useParams();
  const { user } = useAuth();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [copiedDiscord, setCopiedDiscord] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["members", "detail", username.toLowerCase()],
    queryFn: () => fetchMemberByUsername(username),
    enabled: Boolean(username),
  });

  useEffect(() => {
    if (!lightboxOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen]);

  const member = data?.profile ?? null;
  const displayName = member?.display_name || member?.username || "";
  const initial = displayName.trim().charAt(0).toUpperCase() || "?";
  const isSelf = Boolean(member && user && member.id === user.id);

  const socials = member?.socials ?? {};
  const hasSocials = Boolean(
    socials.instagram || socials.discord || socials.steam || socials.spotify,
  );

  async function handleCopyDiscord(handle: string) {
    try {
      await navigator.clipboard.writeText(handle);
      setCopiedDiscord(true);
      window.setTimeout(() => setCopiedDiscord(false), 1800);
    } catch {
      // clipboard blocked
    }
  }

  return (
    <PageTransition className="max-w-2xl space-y-10">
      <div>
        <Link
          to="/members"
          className="inline-flex items-center gap-2 text-sm text-muted transition-colors duration-150 hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Members</span>
        </Link>
      </div>

      {isLoading ? (
        <DelayedFallback delayMs={250}>
          <p className="text-sm text-muted">Loading profile...</p>
        </DelayedFallback>
      ) : error ? (
        <p role="alert" className="text-sm text-danger">
          Could not load profile.
        </p>
      ) : !member ? (
        <div className="space-y-4 border border-border bg-surface p-6">
          <h1 className="text-xl font-semibold text-text">Member not found</h1>
          <p className="text-sm text-muted">
            No member exists with the username @{username}.
          </p>
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-6 border border-border bg-surface p-5 sm:flex-row sm:items-start sm:gap-8 sm:p-7">
            <div className="relative h-44 w-44 shrink-0 border border-border-strong bg-bg sm:h-52 sm:w-52">
              {member.avatar_url ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="View full-size profile picture"
                  className="group relative h-full w-full cursor-pointer overflow-hidden"
                >
                  <img
                    src={member.avatar_url}
                    alt={`${displayName} profile picture`}
                    style={getAvatarImageStyle(member.avatar_url)}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center border border-border bg-bg text-text opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                    <Expand className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>
              ) : (
                <div className="flex h-full w-full items-center justify-center text-4xl font-semibold text-muted">
                  {initial}
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-5">
              <div className="space-y-1.5">
                <h1 className="break-words text-3xl font-semibold text-text">
                  {displayName}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-sm">
                  <span className="text-muted">@{member.username}</span>
                  {member.custom_title ? (
                    <span className="text-accent">{member.custom_title}</span>
                  ) : null}
                </div>
              </div>

              {member.bio ? (
                <p className="text-sm leading-6 text-text">{member.bio}</p>
              ) : null}

              <dl className="grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
                <div className="space-y-1">
                  <dt className="text-xs text-muted">Role</dt>
                  <dd className="font-medium text-text">
                    {member.role === "admin" ? "Owner" : "Member"}
                  </dd>
                </div>

                <div className="space-y-1">
                  <dt className="text-xs text-muted">Joined</dt>
                  <dd className="font-mono text-xs tabular-nums text-text">
                    {formatJoined(member.created_at)}
                  </dd>
                </div>
              </dl>

              {isSelf ? (
                <div className="pt-1">
                  <Link to="/profile">
                    <Button type="button" variant="secondary">
                      Edit your profile
                    </Button>
                  </Link>
                </div>
              ) : null}
            </div>
          </section>

          {hasSocials ? (
            <section className="space-y-4 border border-border bg-surface p-5 sm:p-7">
              <h2 className="text-base font-semibold text-text">Links</h2>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {socials.instagram ? (
                  <a
                    href={buildSocialUrl("instagram", socials.instagram)}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex items-center justify-between border border-border bg-bg px-3.5 py-3 text-sm transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs text-muted">
                        Instagram
                      </span>
                      <span className="block truncate font-mono text-xs text-text">
                        {socials.instagram}
                      </span>
                    </div>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-muted transition-colors duration-150 group-hover:text-text"
                      aria-hidden="true"
                    />
                  </a>
                ) : null}

                {socials.discord ? (
                  <button
                    type="button"
                    onClick={() => void handleCopyDiscord(socials.discord!)}
                    className="group flex cursor-pointer items-center justify-between border border-border bg-bg px-3.5 py-3 text-left text-sm transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs text-muted">Discord</span>
                      <span className="block truncate font-mono text-xs text-text">
                        {copiedDiscord ? "Copied handle" : socials.discord}
                      </span>
                    </div>
                    {copiedDiscord ? (
                      <Check
                        className="h-4 w-4 shrink-0 text-accent"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy
                        className="h-4 w-4 shrink-0 text-muted transition-colors duration-150 group-hover:text-text"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ) : null}

                {socials.steam ? (
                  <a
                    href={buildSocialUrl("steam", socials.steam)}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex items-center justify-between border border-border bg-bg px-3.5 py-3 text-sm transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs text-muted">Steam</span>
                      <span className="block truncate font-mono text-xs text-text">
                        {socials.steam}
                      </span>
                    </div>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-muted transition-colors duration-150 group-hover:text-text"
                      aria-hidden="true"
                    />
                  </a>
                ) : null}

                {socials.spotify ? (
                  <a
                    href={buildSocialUrl("spotify", socials.spotify)}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex items-center justify-between border border-border bg-bg px-3.5 py-3 text-sm transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs text-muted">Spotify</span>
                      <span className="block truncate font-mono text-xs text-text">
                        {socials.spotify}
                      </span>
                    </div>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-muted transition-colors duration-150 group-hover:text-text"
                      aria-hidden="true"
                    />
                  </a>
                ) : null}
              </div>
            </section>
          ) : null}

          {data?.inSecretSanta ? (
            <section className="space-y-3 border border-border bg-surface p-5 sm:p-7">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="text-base font-semibold text-text">
                  Secret Santa 2026 Wishlist
                </h2>
                <Link
                  to="/secret-santa"
                  className="text-xs text-muted transition-colors duration-150 hover:text-text"
                >
                  View planner
                </Link>
              </div>

              <p className="text-sm leading-6 text-muted">
                {data.secretSantaWishlist || "No wishlist notes added yet."}
              </p>
            </section>
          ) : null}
        </>
      )}

      <AnimatePresence>
        {lightboxOpen && member?.avatar_url ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setLightboxOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-4"
          >
            <button
              type="button"
              aria-label="Close full-size photo"
              onClick={() => setLightboxOpen(false)}
              className="absolute top-4 right-4 flex h-11 w-11 cursor-pointer items-center justify-center border border-border bg-surface text-text transition-colors duration-150 hover:border-border-strong"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <motion.img
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              src={member.avatar_url}
              alt={`${displayName} full-size profile picture`}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85dvh] max-w-[92vw] border border-border-strong bg-surface object-contain"
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </PageTransition>
  );
}
