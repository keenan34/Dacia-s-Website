import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { DelayedFallback } from "@/components/DelayedFallback";
import { PageTransition } from "@/components/PageTransition";
import {
  ADMIN_PROFILES_QUERY_KEY,
  deleteMemberProfile,
  fetchAllProfiles,
  updateMemberProfile,
} from "@/features/admin/api";
import { useAuth } from "@/features/auth/AuthContext";
import { MEMBERS_QUERY_KEY } from "@/features/members/api";
import type { UserRole } from "@/lib/types";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

export function AdminPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({});

  const {
    data: profiles = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ADMIN_PROFILES_QUERY_KEY,
    queryFn: fetchAllProfiles,
  });

  const profileMutation = useMutation({
    mutationFn: updateMemberProfile,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_PROFILES_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteMemberProfile,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_PROFILES_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
    },
  });

  const isMutating = profileMutation.isPending || deleteMutation.isPending;

  const pendingMembers = profiles.filter(
    (member) => !member.approved && member.role !== "admin",
  );
  const approvedMembers = profiles.filter(
    (member) => member.approved || member.role === "admin",
  );

  function saveCustomTitle(memberId: string, currentTitle: string) {
    const draft = titleDrafts[memberId];
    if (draft === undefined) return;
    if (draft.trim() === currentTitle.trim()) return;
    profileMutation.mutate({ id: memberId, custom_title: draft });
  }

  return (
    <PageTransition className="space-y-12 sm:space-y-14">
      <section className="space-y-2">
        <h1 className="text-3xl font-semibold text-text sm:text-4xl">
          Admin Desk
        </h1>
        <p className="text-sm leading-6 text-muted">
          Approve incoming signups, assign custom titles, and manage roster
          permissions.
        </p>
      </section>

      {isLoading ? (
        <DelayedFallback delayMs={250}>
          <p className="text-sm text-muted">Loading roster...</p>
        </DelayedFallback>
      ) : error ? (
        <p role="alert" className="text-sm text-danger">
          Failed to load roster.
        </p>
      ) : (
        <>
          <section className="space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold text-text">
                Pending approval
              </h2>
              <span className="font-mono text-xs tabular-nums text-muted">
                {pendingMembers.length} waiting
              </span>
            </div>

            {pendingMembers.length === 0 ? (
              <div className="border border-border bg-surface px-5 py-4 text-sm text-muted">
                No pending requests.
              </div>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {pendingMembers.map((member) => (
                    <div
                      key={member.id}
                      className="space-y-4 border border-border bg-surface p-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <Avatar
                            src={member.avatar_url}
                            name={member.display_name || member.username}
                            size="md"
                          />
                          <span className="font-medium text-text">
                            {member.username}
                          </span>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-muted">
                          {formatDate(member.created_at)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <Button
                          type="button"
                          variant="primary"
                          disabled={isMutating}
                          onClick={() =>
                            profileMutation.mutate({
                              id: member.id,
                              approved: true,
                            })
                          }
                          className="w-full"
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          disabled={isMutating}
                          onClick={() => deleteMutation.mutate(member.id)}
                          className="w-full"
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto border border-border bg-surface md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-bg text-muted">
                      <tr>
                        <th className="border-b border-border px-5 py-3 font-medium">
                          Username
                        </th>
                        <th className="border-b border-border px-5 py-3 font-medium">
                          Signed up
                        </th>
                        <th className="border-b border-border px-5 py-3 text-right font-medium">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <AnimatePresence initial={false}>
                        {pendingMembers.map((member) => (
                          <motion.tr
                            key={member.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.16 }}
                            className="border-b border-border transition-colors duration-150 last:border-b-0 hover:bg-surface-hover"
                          >
                            <td className="px-5 py-4 font-medium text-text">
                              <div className="flex items-center gap-3">
                                <Avatar
                                  src={member.avatar_url}
                                  name={member.display_name || member.username}
                                  size="md"
                                />
                                <span>{member.username}</span>
                              </div>
                            </td>
                            <td className="px-5 py-4 font-mono text-xs tabular-nums text-muted">
                              {formatDate(member.created_at)}
                            </td>
                            <td className="px-5 py-4 text-right">
                              <div className="inline-flex items-center gap-2">
                                <Button
                                  type="button"
                                  variant="primary"
                                  disabled={isMutating}
                                  onClick={() =>
                                    profileMutation.mutate({
                                      id: member.id,
                                      approved: true,
                                    })
                                  }
                                  className="px-3.5 py-1.5 text-xs"
                                >
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  variant="danger"
                                  disabled={isMutating}
                                  onClick={() =>
                                    deleteMutation.mutate(member.id)
                                  }
                                  className="px-3.5 py-1.5 text-xs"
                                >
                                  Delete
                                </Button>
                              </div>
                            </td>
                          </motion.tr>
                        ))}
                      </AnimatePresence>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold text-text">Roster</h2>
              <span className="font-mono text-xs tabular-nums text-muted">
                {approvedMembers.length} approved
              </span>
            </div>

            {approvedMembers.length === 0 ? (
              <div className="border border-border bg-surface px-5 py-4 text-sm text-muted">
                No approved members yet.
              </div>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {approvedMembers.map((member) => {
                    const isSelf = member.id === user?.id;
                    const titleVal =
                      titleDrafts[member.id] ?? member.custom_title ?? "";

                    return (
                      <div
                        key={member.id}
                        className="space-y-4 border border-border bg-surface p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <Link
                            to={`/members/${encodeURIComponent(member.username)}`}
                            className="flex items-center gap-3 transition-opacity duration-150 hover:opacity-85"
                          >
                            <Avatar
                              src={member.avatar_url}
                              name={member.display_name || member.username}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-text">
                                {member.username}
                              </p>
                              <p className="truncate text-xs text-muted">
                                {member.display_name || "—"}
                              </p>
                            </div>
                          </Link>
                          <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                            {formatDate(member.created_at)}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs text-muted">
                            Custom title
                          </label>
                          <input
                            type="text"
                            value={titleVal}
                            maxLength={40}
                            placeholder="e.g. Founder, DJ, Always Late"
                            onChange={(e) =>
                              setTitleDrafts((prev) => ({
                                ...prev,
                                [member.id]: e.target.value,
                              }))
                            }
                            onBlur={() =>
                              saveCustomTitle(
                                member.id,
                                member.custom_title ?? "",
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.currentTarget.blur();
                              }
                            }}
                            className="min-h-[44px] w-full rounded-base border border-border bg-bg px-3 py-2 text-base text-text placeholder:text-muted focus:border-text focus:outline-none"
                          />
                        </div>

                        <div className="flex items-center gap-3">
                          <select
                            aria-label={`Role for ${member.username}`}
                            value={member.role}
                            disabled={isSelf || profileMutation.isPending}
                            onChange={(event) =>
                              profileMutation.mutate({
                                id: member.id,
                                role: event.target.value as UserRole,
                              })
                            }
                            className="min-h-[44px] flex-1 cursor-pointer rounded-base border border-border bg-bg px-3 py-2 text-base text-text transition-colors duration-150 focus:border-text focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <option value="member">member</option>
                            <option value="admin">admin</option>
                          </select>

                          {isSelf ? (
                            <span className="px-2 text-xs text-muted">
                              Owner
                            </span>
                          ) : (
                            <Button
                              type="button"
                              variant="danger"
                              disabled={profileMutation.isPending}
                              onClick={() =>
                                profileMutation.mutate({
                                  id: member.id,
                                  approved: false,
                                  role: "member",
                                })
                              }
                            >
                              Revoke
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto border border-border bg-surface md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-bg text-muted">
                      <tr>
                        <th className="border-b border-border px-5 py-3 font-medium">
                          Member
                        </th>
                        <th className="border-b border-border px-5 py-3 font-medium">
                          Custom title
                        </th>
                        <th className="border-b border-border px-5 py-3 font-medium">
                          Role
                        </th>
                        <th className="border-b border-border px-5 py-3 font-medium">
                          Joined
                        </th>
                        <th className="border-b border-border px-5 py-3 text-right font-medium">
                          Access
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <AnimatePresence initial={false}>
                        {approvedMembers.map((member) => {
                          const isSelf = member.id === user?.id;
                          const titleVal =
                            titleDrafts[member.id] ?? member.custom_title ?? "";

                          return (
                            <motion.tr
                              key={member.id}
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.16 }}
                              className="border-b border-border transition-colors duration-150 last:border-b-0 hover:bg-surface-hover"
                            >
                              <td className="px-5 py-4 font-medium text-text">
                                <Link
                                  to={`/members/${encodeURIComponent(member.username)}`}
                                  className="inline-flex items-center gap-3 transition-colors duration-150 hover:text-accent"
                                >
                                  <Avatar
                                    src={member.avatar_url}
                                    name={
                                      member.display_name || member.username
                                    }
                                    size="md"
                                  />
                                  <div>
                                    <span className="block">
                                      {member.username}
                                    </span>
                                    {member.display_name &&
                                    member.display_name !== member.username ? (
                                      <span className="block text-xs font-normal text-muted">
                                        {member.display_name}
                                      </span>
                                    ) : null}
                                  </div>
                                </Link>
                              </td>
                              <td className="px-5 py-4">
                                <input
                                  type="text"
                                  aria-label={`Custom title for ${member.username}`}
                                  value={titleVal}
                                  maxLength={40}
                                  placeholder="Add title..."
                                  onChange={(e) =>
                                    setTitleDrafts((prev) => ({
                                      ...prev,
                                      [member.id]: e.target.value,
                                    }))
                                  }
                                  onBlur={() =>
                                    saveCustomTitle(
                                      member.id,
                                      member.custom_title ?? "",
                                    )
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-40 rounded-base border border-border bg-bg px-2.5 py-1.5 text-sm text-text placeholder:text-muted transition-colors duration-150 hover:border-border-strong focus:border-text focus:outline-none"
                                />
                              </td>
                              <td className="px-5 py-4">
                                <select
                                  aria-label={`Role for ${member.username}`}
                                  value={member.role}
                                  disabled={isSelf || profileMutation.isPending}
                                  onChange={(event) =>
                                    profileMutation.mutate({
                                      id: member.id,
                                      role: event.target.value as UserRole,
                                    })
                                  }
                                  className="cursor-pointer rounded-base border border-border bg-bg px-2.5 py-1.5 text-sm text-text transition-colors duration-150 hover:border-border-strong focus:border-text focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  <option value="member">member</option>
                                  <option value="admin">admin</option>
                                </select>
                              </td>
                              <td className="px-5 py-4 font-mono text-xs tabular-nums text-muted">
                                {formatDate(member.created_at)}
                              </td>
                              <td className="px-5 py-4 text-right">
                                {isSelf ? (
                                  <span className="text-xs text-muted">
                                    Owner
                                  </span>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="danger"
                                    disabled={profileMutation.isPending}
                                    onClick={() =>
                                      profileMutation.mutate({
                                        id: member.id,
                                        approved: false,
                                        role: "member",
                                      })
                                    }
                                    className="px-3.5 py-1.5 text-xs"
                                  >
                                    Revoke
                                  </Button>
                                )}
                              </td>
                            </motion.tr>
                          );
                        })}
                      </AnimatePresence>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {profileMutation.isError || deleteMutation.isError ? (
        <p role="alert" className="text-sm text-danger">
          Could not update member.
        </p>
      ) : null}
    </PageTransition>
  );
}
