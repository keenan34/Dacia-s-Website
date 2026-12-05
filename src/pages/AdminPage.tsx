import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";
import { supabase } from "@/lib/supabase";
import type { Profile, UserRole } from "@/lib/types";

async function fetchAllProfiles(): Promise<Profile[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, role, approved, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as Profile[];
}

async function updateProfile(input: {
  id: string;
  role?: UserRole;
  approved?: boolean;
}) {
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }

  const patch: Partial<Pick<Profile, "role" | "approved">> = {};
  if (input.role !== undefined) patch.role = input.role;
  if (input.approved !== undefined) patch.approved = input.approved;

  const { error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", input.id);

  if (error) {
    throw error;
  }
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

export function AdminPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const {
    data: profiles = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["admin", "profiles"],
    queryFn: fetchAllProfiles,
  });

  const profileMutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "profiles"] });
    },
  });

  const pendingMembers = profiles.filter(
    (member) => !member.approved && member.role !== "admin",
  );
  const approvedMembers = profiles.filter(
    (member) => member.approved || member.role === "admin",
  );

  return (
    <PageTransition className="space-y-12 sm:space-y-14">
      <section className="space-y-2">
        <h1 className="text-3xl font-semibold text-text sm:text-4xl">
          Admin Desk
        </h1>
        <p className="text-sm leading-6 text-muted">
          Approve incoming signups and manage roster permissions.
        </p>
      </section>

      {isLoading ? (
        <p className="text-sm text-muted">Loading roster...</p>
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
                      <Button
                        type="button"
                        variant="primary"
                        disabled={profileMutation.isPending}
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
                              <Button
                                type="button"
                                variant="primary"
                                disabled={profileMutation.isPending}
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
                    return (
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
                            <div className="min-w-0">
                              <p className="truncate font-medium text-text">
                                {member.username}
                              </p>
                              <p className="truncate text-xs text-muted">
                                {member.display_name || "—"}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                            {formatDate(member.created_at)}
                          </span>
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
                          Username
                        </th>
                        <th className="border-b border-border px-5 py-3 font-medium">
                          Display name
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
                                <div className="flex items-center gap-3">
                                  <Avatar
                                    src={member.avatar_url}
                                    name={
                                      member.display_name || member.username
                                    }
                                    size="md"
                                  />
                                  <span>{member.username}</span>
                                </div>
                              </td>
                              <td className="px-5 py-4 text-muted">
                                {member.display_name || "—"}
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

      {profileMutation.isError ? (
        <p role="alert" className="text-sm text-danger">
          Could not update member.
        </p>
      ) : null}
    </PageTransition>
  );
}
